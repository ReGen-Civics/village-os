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
import { attrOf, isTag, mailText, readEntities, readMail, withoutAttr, writeMail, type MailNode, type MailTag } from "../../../shared/comms/mailHtml";
import { loadEmailVillage } from "./render";

const blank = (n: MailNode): boolean => "text" in n && n.text.trim() === "";
const solid = (nodes: readonly MailNode[]): MailNode[] => nodes.filter((n) => !blank(n));
/** Text of our own HTML, tags off and entities read, on one line. */
const plain = (nodes: readonly MailNode[]): string => mailText(nodes).replace(/\s+/g, " ").trim();
const styleOf = (tag: MailTag): string => attrOf(tag.attrs, "style");
const withStyle = (attrs: string, style: string): string => `${withoutAttr(attrs, "style")} style="${style}"`;
const sizeOf = (style: string): number => Number(/font-size:\s?(\d{1,3})px/i.exec(style)?.[1] ?? 0);
const has = (nodes: readonly MailNode[], test: (tag: MailTag) => boolean): boolean => nodes.some((n) => isTag(n) && (test(n) || has(n.kids, test)));
/** The words of an element that holds only text, still escaped; null when it holds anything else. */
const onlyText = (tag: MailTag): string | null => (tag.kids.every((n) => "text" in n) ? writeMail(tag.kids) : null);

/** A sender's anchor drawn as a button. */
const isButton = (a: MailTag): boolean => /display:\s?inline-block/i.test(styleOf(a)) && /background(-color)?:/i.test(styleOf(a));

function buttonFrom(l: MailLook, a: MailTag, label: string): MailNode | null {
  const safe = safeUrl(readEntities(attrOf(a.attrs, "href")));
  return safe ? { whole: houseButton(l, label, safe) } : null;
}

/** "What you bring:" as a label's words, or null when it is no label. */
function labelWords(text: string, colon: boolean): string | null {
  const t = text.trim();
  const words = colon ? t.slice(0, -1) : t;
  return (!colon || t.endsWith(":")) && words.length >= 2 && words.length <= 48 && !/[.!?:]/.test(words) ? words : null;
}

/** The address a paragraph offers to paste ("If the button does nothing, paste this: https://...") and the words before it. */
function pasteOf(n: MailNode): { words: string; url: string } | null {
  if (!isTag(n, "p") || !n.kids.every((k) => "text" in k || isTag(k, "br"))) return null;
  const said = n.kids.map((k) => ("text" in k ? k.text : " ")).join("").trim();
  const at = Math.max(said.lastIndexOf(" "), said.lastIndexOf("\n"), said.lastIndexOf(":http") + 1);
  const [words, url] = [said.slice(0, at).trim(), said.slice(at).trim()];
  return words.endsWith(":") && /^https?:\/\/./.test(url) ? { words, url } : null;
}

const allNodes = (nodes: readonly MailNode[]): MailNode[] => nodes.flatMap((n) => (isTag(n) ? [n, ...allNodes(n.kids)] : [n]));
/** `change` on every list of siblings, inside out. */
const everyList = (nodes: MailNode[], change: (list: MailNode[]) => MailNode[]): MailNode[] =>
  change(nodes.map((n) => (isTag(n) ? { ...n, kids: everyList(n.kids, change) } : n)));
/** `change` on every node in reading order; what it returns takes the node's place, and null leaves the node to its own kids. */
const everyNode = (nodes: MailNode[], change: (n: MailNode) => MailNode[] | null): MailNode[] =>
  nodes.flatMap((n) => change(n) ?? [isTag(n) ? { ...n, kids: everyNode(n.kids, change) } : n]);

/** Three or more "Name: value" paragraphs in a row become a table of rows. */
function rowsOf(list: MailNode[]): MailNode[] {
  const fact = (n: MailNode): { name: string; value: string } | null => {
    if (!isTag(n, "p")) return null;
    const [bold, ...rest] = blank(n.kids[0] ?? { text: "" }) ? n.kids.slice(1) : n.kids;
    const name = isTag(bold, "strong") ? onlyText(bold) : null;
    if (!name || !name.endsWith(":") || name.length > 61 || !rest.every((k) => "text" in k)) return null;
    return { name: name.slice(0, -1), value: writeMail(rest).trim() };
  };
  const tag = (name: string, attrs: string, kids: MailNode[]): MailTag => ({ name, attrs, kids, end: `</${name}>` });
  const out: MailNode[] = [];
  for (let n = 0; n < list.length; ) {
    const facts: { name: string; value: string }[] = [];
    let end = n;
    for (let k = n; k < list.length; k++) {
      const one = fact(list[k]);
      if (one) facts.push(one);
      else if (!blank(list[k]) || !facts.length) break;
      end = k + 1;
    }
    if (facts.length >= 3) out.push(tag("table", "", facts.map((f) => tag("tr", "", [tag("td", ' style="font-weight:600"', [{ text: f.name }]), tag("td", "", [{ text: f.value }])]))));
    else out.push(...list.slice(n, (end = Math.max(end, n + 1))));
    n = end;
  }
  return out;
}

/** The lines that stand over something, and the line between two languages. */
function labelled(list: MailNode[], l: MailLook): MailNode[] {
  const label = (words: string): MailNode => ({ whole: houseLabel(l, words) });
  const line = (n: MailNode | undefined): boolean => isTag(n, "p") && /^\*\s?\*\s?\*$/.test((onlyText(n) ?? "").trim());
  let next: MailNode | undefined;
  const nexts = new Array<MailNode | undefined>(list.length);
  for (let n = list.length - 1; n >= 0; n--) {
    nexts[n] = next;
    if (!blank(list[n])) next = list[n];
  }
  return list.flatMap((n, at): MailNode[] => {
    if (!isTag(n, "p")) return [n];
    if (line(n)) return [{ whole: `<div style="margin:26px 0;height:1px;font-size:0;line-height:0;background-color:${l.line};">&nbsp;</div>` }];
    const only = n.kids.length === 1 ? n.kids[0] : null;
    const bold = only && isTag(only, "strong") ? onlyText(only) : null;
    // A short line over a list, or a bold line alone, is a label.
    const over = isTag(nexts[at], "ul") ? labelWords(bold ?? onlyText(n) ?? "", true) : null;
    const alone = over ?? (bold ? labelWords(bold, false) : null);
    if (alone) return [label(alone)];
    // So is a short line over the lines it names.
    const [first, br, then] = n.kids;
    const names = first && "text" in first && isTag(br, "br") && !isTag(blank(then ?? { text: "" }) ? n.kids[3] : then, "a") ? labelWords(first.text, true) : null;
    if (names) return [label(names), { ...n, kids: n.kids.slice(2) }];
    // The first of two languages leaves its link to the second, so its last line has nothing to point at.
    const last = n.kids.at(-1);
    if (line(nexts[at]) && last && "text" in last && last.text.endsWith(":")) return [{ ...n, kids: [...n.kids.slice(0, -1), { text: `${last.text.slice(0, -1)}.` }] }];
    return [n];
  });
}

/** One element's own style in the look, in place of the sender's. */
function dressed(n: MailTag, l: MailLook): MailTag {
  const body = houseText(l);
  const small = smallText(l);
  const was = styleOf(n);
  const size = sizeOf(was);
  const keep = /white-space:\s?pre-wrap/i.test(was) ? "white-space:pre-wrap;" : "";
  const bold = /font-weight:\s?(600|700|bold)/i.test(was);
  const wear = (style: string): MailTag => ({ ...n, attrs: withStyle(n.attrs, style) });
  const quoted = `margin:0 0 18px 0;padding:2px 0 2px 16px;border-left:3px solid ${l.rule};${body}${keep}`;
  const tag = n.name.toLowerCase();
  switch (tag) {
    case "p":
      // A code to type: large, spaced, on a ground of its own.
      if (size >= 24 && /letter-spacing/i.test(was)) {
        return wear(`margin:4px 0 22px 0;padding:18px 12px;text-align:center;background-color:${l.ground};border-radius:12px;font-family:${l.fontTitle};font-size:32px;line-height:40px;letter-spacing:6px;font-weight:500;color:${l.ink};`);
      }
      if (/border-left:/i.test(was)) return wear(quoted);
      if (size > 0 && size <= 14) return wear(`margin:18px 0 0 0;${small}${keep}`);
      return wear(`margin:0 0 18px 0;${body}${keep}`);
    case "blockquote":
      return wear(quoted);
    case "ul":
    case "ol":
      return wear(`margin:0 0 18px 0;padding:0 0 0 22px;${body}`);
    case "li":
      return wear(`margin:0 0 8px 0;${body}`);
    case "table":
      return wear(`width:100%;border-collapse:collapse;margin:0 0 22px 0;`);
    case "td":
    case "th": {
      const cell = wear(`padding:10px 12px 10px 0;vertical-align:top;border-bottom:1px solid ${l.line};font-family:${l.fontBody};font-size:15px;line-height:22px;color:${bold ? l.link : l.ink};${bold ? "font-weight:500;" : ""}${keep}`);
      const field = bold ? onlyText(n) : null;
      return field ? { ...cell, kids: [{ text: fieldWords(field) }] } : cell;
    }
    case "a":
      return wear(isButton(n) ? houseChipStyle(l) : `color:${l.link};text-decoration:underline;`);
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6":
      return wear(`margin:0 0 14px 0;font-family:${l.fontTitle};font-size:${tag === "h1" || tag === "h2" ? 28 : 20}px;line-height:1.25;font-weight:500;color:${l.title};`);
    default:
      return n;
  }
}

const smallText = (l: MailLook): string => `font-family:${l.fontBody};font-size:14px;line-height:22px;color:${l.muted};`;

/** A form's field, named as its code names it ("heardFrom"), in words. Anything else stays as it is. */
function fieldWords(field: string): string {
  if (field.length > 60 || !/^[a-z][a-zA-Z_-]*$/.test(field)) return field;
  const words = field.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").toLowerCase();
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The sender's words, each element wearing the look. */
export function restyle(words: MailNode[], l: MailLook): string {
  const links = allNodes(words).filter((n): n is MailTag => isTag(n, "a"));
  const pasted = allNodes(words).map(pasteOf).find((p) => p)?.url ?? null;
  let main = links.some(isButton);
  let drawn = false;
  const firstButton = (a: MailTag, label: string): MailNode | null => {
    const button = main ? null : buttonFrom(l, a, capital(label));
    if (button) main = true;
    return button;
  };
  let nodes = everyList(words, (list) => labelled(rowsOf(list), l));
  nodes = everyNode(nodes, (n) => {
    if (!isTag(n, "p")) return null;
    // The address to paste when the button fails is small print.
    const paste = pasteOf(n);
    if (paste) return [{ whole: `<p style="margin:14px 0 18px 0;${smallText(l)}">${paste.words}<br><span style="word-break:break-all;">${paste.url}</span></p>` }];
    // A link alone on its line is the thing to do: the button, with what the sender said beside it under it.
    const [a, aside, more] = solid(n.kids);
    const label = isTag(a, "a") && !isButton(a) ? onlyText(a) : null;
    if (!isTag(a, "a") || label === null || more) return null;
    const beside = aside && "text" in aside ? aside.text.trim() : "";
    const inner = beside.endsWith(").") ? beside.slice(1, -2) : beside.slice(1, -1);
    if (aside && (!beside.startsWith("(") || !(beside.endsWith(")") || beside.endsWith(").")) || /[()]/.test(inner))) return null;
    const button = firstButton(a, label);
    if (!button) return null;
    return aside ? [button, { name: "p", attrs: ' style="font-size:13px"', kids: [{ text: `${capital(inner)}.` }], end: "</p>" }] : [button];
  });
  // The same act inside a sentence, when the email offers its address to paste.
  if (pasted) {
    nodes = everyNode(nodes, (n) => {
      const a = isTag(n, "p") ? allNodes(n.kids).find((k): k is MailTag => isTag(k, "a")) : undefined;
      const label = a && !isButton(a) && attrOf(a.attrs, "href") === pasted ? onlyText(a) : null;
      const button = a && label ? firstButton(a, label) : null;
      return button && isTag(n) ? [{ ...n, kids: everyNode(n.kids, (k) => (k === a ? [{ text: label! }] : null)) }, button] : null;
    });
  }
  // A button standing alone in its paragraph or block becomes the village's button: the first one. An email has one main act, so another is a link.
  nodes = everyNode(nodes, (n) => {
    const [a, more] = isTag(n, "p", "div") ? solid(n.kids) : [];
    const label = isTag(a, "a") && isButton(a) && !more ? onlyText(a) : null;
    const button = isTag(a, "a") && label !== null ? buttonFrom(l, a, label) : null;
    if (!button || !isTag(a)) return null;
    if (drawn) return [{ name: "p", attrs: "", kids: [{ ...a, attrs: withStyle(a.attrs, "") }], end: "</p>" }];
    drawn = true;
    return [button];
  });
  return writeMail(everyList(nodes, (list) => list.map((n) => (isTag(n) ? dressed(n, l) : n))));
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

/** The senders' shell: a card of 520 or 560 pixels, a coloured band, then the words. */
function shellOf(nodes: MailNode[]): { band: MailNode[]; words: MailNode[] } | null {
  const [card, other] = solid(nodes);
  if (other || !isTag(card, "div") || !/^max-width:5\d0px/i.test(styleOf(card))) return null;
  const [band, words, more] = solid(card.kids);
  if (more || !isTag(band, "div") || !isTag(words, "div") || !/^background:/i.test(styleOf(band)) || !/^padding:/i.test(styleOf(words))) return null;
  return { band: band.kids, words: words.kids };
}

/** The spaces around some nodes, gone. */
function trimmed(nodes: MailNode[]): MailNode[] {
  let [from, to] = [0, nodes.length];
  while (from < to && blank(nodes[from])) from++;
  while (to > from && blank(nodes[to - 1])) to--;
  return nodes.slice(from, to);
}

/** A goodbye the sender wrote ("With love," over "The Harbour team"), and how many nodes it takes from the end. */
function goodbye(words: MailNode[]): { signOff: string; team: string; from: number } | null {
  const lines: { said: string; at: number }[] = [];
  for (let n = words.length - 1; n >= 0 && lines.length < 2; n--) {
    const p = words[n];
    if (blank(p)) continue;
    if (!isTag(p, "p") || !p.kids.every((k) => "text" in k || isTag(k, "br"))) return null;
    const said = mailText(p.kids, "\n").split("\n").map((x) => x.trim()).filter(Boolean);
    // Only a paragraph that is all goodbye goes.
    if (lines.length + said.length > 2) return null;
    lines.unshift(...said.map((x) => ({ said: x, at: n })));
  }
  const [signOff, team] = lines;
  if (!team || !signOff.said.endsWith(",") || signOff.said.length > 41 || team.said.length > 70 || !/^(the|el equipo)\b/i.test(team.said)) return null;
  return { signOff: signOff.said, team: team.said, from: signOff.at };
}

/** One email's HTML in the house document, or null when it already wears a frame of the look or has no words. */
export function dressInHouse(email: Pick<OutgoingEmail, "subject" | "html"> & { origin?: string }, village: EmailVillage): string | null {
  const l = village.mail;
  const html = String(email.html ?? "");
  if (!l || !html.trim() || html.includes(HOUSE_MARK)) return null;
  const read = readMail(html);
  if (!read) return null;
  const page = read.find((n): n is MailTag => isTag(n, "html"));
  const inside = (page?.kids ?? read).find((n): n is MailTag => isTag(n, "body"))?.kids ?? page?.kids ?? read;
  const shell = shellOf(inside);
  let words = trimmed(shell ? shell.words : inside);
  // One block around everything says nothing the document does not.
  if (words.length === 1 && isTag(words[0], "div") && !has(words[0].kids, (t) => isTag(t, "div"))) words = trimmed(words[0].kids);
  // The come-and-play block is drawn in the look already (shared/comms/comeAndPlay.ts): it goes in whole, after the letter.
  const at = words.findIndex((n) => isTag(n, "table") && attrOf(n.attrs, "class") === "vl-wash");
  const extra = at >= 0 ? writeMail(words.slice(at)) : null;
  if (at >= 0) words = trimmed(words.slice(0, at));
  // Text outside any element would lose its face: a sender that writes none is left alone.
  if (!has(words, (t) => isTag(t, "p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "table", "div"))) return null;
  // The band's last line is a heading when it says more than the village's name.
  const band = shell ? plain(shell.band) : "";
  const heading = band && band !== village.name.trim() && !band.toLowerCase().includes(" submission") ? band : null;
  // A heading the words open with is the title, so every title is drawn alike.
  const opens = isTag(words[0], "h1", "h2", "h3") && onlyText(words[0]) !== null ? plain([words[0]]) : null;
  if (opens !== null) words = trimmed(words.slice(1));
  const own = opens === null && has(words, (t) => isTag(t, "h1", "h2", "h3"));
  const code = has(words, (t) => isTag(t, "p") && /letter-spacing/i.test(styleOf(t)));
  const title = opens ?? (own || code ? null : (heading ?? titleOf(email.subject)));
  // Words that only say the title again are not said twice.
  if (title && words.length > 1 && isTag(words[0], "p") && plain([words[0]]) === title) words = trimmed(words.slice(1));
  const lang = /^[a-zA-Z-]{2,10}$/.exec(attrOf(page?.attrs ?? "", "lang"))?.[0] ?? languageOf(plain(words));
  const w = comeAndPlayWords(lang.startsWith("es") ? "es" : "en");
  // A bare "The team" is the signature, and is drawn as one.
  const end = words.at(-1);
  if (isTag(end, "p") && /^(The team|El equipo)$/i.test(plain([end]))) words = trimmed(words.slice(0, -1));
  // So is a goodbye the sender wrote.
  const bye = signsOff(words, village.name) ? goodbye(words) : null;
  if (bye) words = trimmed(words.slice(0, bye.from));
  const signature = bye ? houseSignature(l, bye) : TO_THE_TEAM.test(email.origin ?? "") || signsOff(words, village.name) ? "" : houseSignature(l, { team: w.team(village.name) });
  // The signature stands over the small print that closes an email, and after everything else.
  let print = words.length;
  for (let n = words.length - 1; n >= 0; n--) {
    const p = words[n];
    const size = isTag(p, "p") ? sizeOf(styleOf(p)) : 0;
    if (size >= 10 && size <= 14) print = n;
    else if (!blank(p)) break;
  }
  const inner = print > 0 ? `${restyle(words.slice(0, print), l)}${signature}${restyle(words.slice(print), l)}` : `${restyle(words, l)}${signature}`;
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
