/**
 * A SMALL READER FOR THE HTML OF OUR OWN EMAILS (shared/comms/houseMail.ts and
 * server/lib/comms/houseDress.ts). It walks the string once, left to right, so
 * a long or odd email costs its length and no more, whatever somebody typed.
 *
 * NOTHING IS LOST. `writeMail(readMail(html))` is `html`: a piece nobody
 * changes goes out as it came in. It cleans nothing and is no sanitizer: the
 * senders escape what a person typed before it gets here.
 */

export interface MailTag {
  name: string;
  /** Everything between the name and the closing bracket, as written. */
  attrs: string;
  kids: MailNode[];
  /** The closing tag as written; empty when the email never closed it. */
  end: string;
}
/** Text (still escaped), an element, or a piece to leave exactly as it is: a comment, a stylesheet, something drawn. */
export type MailNode = { text: string } | { whole: string } | MailTag;

export type MailToken = { kind: "text" | "whole" | "open" | "close"; raw: string; name: string; attrs: string };

const VOID = new Set(["br", "img", "hr", "input", "meta", "link", "wbr", "col"]);
const RAW = new Set(["style", "script", "title"]);
const isLetter = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z");
const endsName = (c: string): boolean => c === "" || c === ">" || c === "/" || c.trim() === "";

/** The email as tags and text, in order. Joining every `raw` gives the email back. */
export function mailTokens(html: string): MailToken[] {
  const out: MailToken[] = [];
  const push = (kind: MailToken["kind"], from: number, to: number, name = "", attrs = "") => out.push({ kind, raw: html.slice(from, to), name, attrs });
  let text = 0;
  let at = 0;
  while (at < html.length) {
    at = html.indexOf("<", at);
    if (at < 0) break;
    const next = html.charAt(at + 1);
    let stop = -1;
    let name = "";
    let kind: MailToken["kind"] = "whole";
    let attrs = "";
    if (next === "!") {
      const comment = html.startsWith("<!--", at);
      const end = html.indexOf(comment ? "-->" : ">", at + 2);
      // Never closed: the rest is one piece, so nothing is searched for twice.
      stop = end < 0 ? html.length : end + (comment ? 3 : 1);
    } else if (isLetter(next) || (next === "/" && isLetter(html.charAt(at + 2)))) {
      kind = next === "/" ? "close" : "open";
      const start = kind === "close" ? at + 2 : at + 1;
      let n = start;
      while (!endsName(html.charAt(n))) n++;
      name = html.slice(start, n).toLowerCase();
      // The closing bracket, past any inside a quoted value.
      let quote = "";
      let e = n;
      for (; e < html.length; e++) {
        const c = html.charAt(e);
        if (quote) quote = c === quote ? "" : quote;
        else if (c === ">") break;
        else if (c === '"' || c === "'") quote = c;
      }
      if (e >= html.length) break; // A tag that never ends: the rest is text.
      attrs = html.slice(n, e);
      stop = e + 1;
      if (kind === "open" && RAW.has(name)) {
        const close = html.toLowerCase().indexOf(`</${name}`, stop);
        const end = close < 0 ? -1 : html.indexOf(">", close);
        stop = end < 0 ? html.length : end + 1;
        kind = "whole";
      }
    }
    if (stop < 0) {
      at++;
      continue;
    }
    if (at > text) push("text", text, at);
    push(kind, at, stop, name, attrs);
    text = at = stop;
  }
  if (text < html.length) push("text", text, html.length);
  return out;
}

/** Deeper than any email we write: past it an email is left as its sender wrote it. */
const MAX_DEPTH = 60;

/** The email as a tree, or null when it is nested too deep to be one of ours. */
export function readMail(html: string): MailNode[] | null {
  const top: MailNode[] = [];
  const open: MailTag[] = [];
  const here = () => open.at(-1)?.kids ?? top;
  for (const t of mailTokens(html)) {
    if (t.kind === "text") here().push({ text: t.raw });
    else if (t.kind === "whole") here().push({ whole: t.raw });
    else if (t.kind === "open") {
      const tag: MailTag = { name: t.raw.slice(1, 1 + t.name.length), attrs: t.attrs, kids: [], end: "" };
      here().push(tag);
      if (VOID.has(t.name) || t.attrs.endsWith("/")) continue;
      open.push(tag);
      if (open.length > MAX_DEPTH) return null;
    } else {
      let n = open.length - 1;
      while (n >= 0 && open[n].name.toLowerCase() !== t.name) n--;
      if (n < 0) here().push({ whole: t.raw });
      else {
        open[n].end = t.raw;
        open.length = n;
      }
    }
  }
  return top;
}

export const isTag = (n: MailNode | undefined, ...names: string[]): n is MailTag => !!n && "kids" in n && (names.length === 0 || names.includes(n.name.toLowerCase()));

export function writeMail(nodes: readonly MailNode[]): string {
  return nodes.map((n) => ("text" in n ? n.text : "whole" in n ? n.whole : `<${n.name}${n.attrs}>${writeMail(n.kids)}${n.end}`)).join("");
}

const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&amp;": "&" };
/** Entities read once each: "&amp;lt;" is the text "&lt;", and never a bracket. */
export const readEntities = (s: string): string => s.replace(/&(?:nbsp|lt|gt|quot|#39|amp);/g, (e) => ENTITIES[e]);

const BREAKS = new Set(["br", "p", "div", "li", "h1", "h2", "h3", "h4", "h5", "h6", "td", "tr"]);

/** The words of some HTML as plain text, with `gap` where a line ends. Plain text, so whoever puts it in an email escapes it. */
export function mailText(nodes: readonly MailNode[], gap = " "): string {
  const said = (list: readonly MailNode[]): string => list.map((n) => ("text" in n ? readEntities(n.text) : "whole" in n ? "" : said(n.kids) + (BREAKS.has(n.name.toLowerCase()) ? gap : ""))).join("");
  return said(nodes);
}

/** One attribute's value as written, or "". */
export function attrOf(attrs: string, name: string): string {
  return spanOf(attrs, name)?.value ?? "";
}

function spanOf(attrs: string, name: string): { from: number; to: number; value: string } | null {
  const low = attrs.toLowerCase();
  const key = `${name}="`;
  let at = low.indexOf(key);
  while (at > 0 && low.charAt(at - 1).trim() !== "" && low.charAt(at - 1) !== '"') at = low.indexOf(key, at + 1);
  const end = at < 0 ? -1 : attrs.indexOf('"', at + key.length);
  return end < 0 ? null : { from: at, to: end + 1, value: attrs.slice(at + key.length, end) };
}

/** The attributes with this one gone. */
export function withoutAttr(attrs: string, name: string): string {
  const s = spanOf(attrs, name);
  return s ? `${attrs.slice(0, s.from).trimEnd()}${attrs.slice(s.to)}` : attrs;
}
