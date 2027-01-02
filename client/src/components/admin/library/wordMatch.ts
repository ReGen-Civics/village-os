/**
 * FIND WORDS: HOW A TYPED LINE MATCHES (design LIBRARY.md 2.4, "How it matches"). PURE.
 *
 * - Typed what you see: each entry is searched in the platform's words, the village's words, and both with every
 *   `{word}` filled the way a member reads them, so "Welcome to {village}" is found by "Welcome to Amora".
 * - Case, accents, spacing and punctuation are ignored (`**bold**` marks too).
 * - Roughly: the whole line in that order ranks first, then all the typed words in any order, then most of them, then
 *   the field's label and its "where it shows" line. The top 20 are kept.
 *
 * Submitted text is data: nothing here reads an entry's words as anything but letters to compare.
 */
import { fillVars } from "@shared/pageContent/resolve";
import type { PageVars } from "@shared/pageContent/types";
import type { WordEntry } from "@/lib/pageWords/wordIndex";

export const TOP = 20;

const ch = (code: number) => String.fromCharCode(code);
/** Combining accents, left after NFD splits a letter from its accent. */
const MARKS = new RegExp(`[${ch(0x300)}-${ch(0x36f)}]+`, "g");
/** Spaces, punctuation and symbols (ASCII, Latin-1 and general punctuation), each run one gap. */
const GAPS = new RegExp(`[\\s!-/:-@[-${ch(0x60)}{-~${ch(0xa0)}-${ch(0xbf)}${ch(0xd7)}${ch(0xf7)}${ch(0x2000)}-${ch(0x206f)}]+`, "g");

/** Lower case, no accents, letters and digits only, single spaces. */
export function normalise(text: string): string {
  return text
    .normalize("NFD")
    .replace(MARKS, "")
    .toLowerCase()
    .replace(GAPS, " ")
    .trim();
}

export interface Match {
  entry: WordEntry;
  score: number;
  /** The whole typed line stands in the words, in order. */
  phrase: boolean;
}

/** The words an entry is searched in: what it says now and the platform's, each raw and filled. */
function haystack(entry: WordEntry, vars: PageVars): string {
  const forms = [entry.now, entry.platform, fillVars(entry.now, vars), fillVars(entry.platform, vars)];
  // " | " is a gap no typed line can bridge (it normalises to a space between two forms, never inside one).
  return normalise(forms.filter((f, i) => forms.indexOf(f) === i).join(" | "));
}

function about(entry: WordEntry): string {
  return normalise([entry.pageLabel, entry.sectionLabel, entry.shows, entry.field.label, entry.listLabel ?? "", entry.rowLabel ?? ""].join(" "));
}

/** One entry's score for a typed line; 0 is no match. */
export function scoreEntry(entry: WordEntry, query: string, vars: PageVars): Match | null {
  const q = normalise(query);
  if (!q) return null;
  const words = q.split(" ");
  const text = ` ${haystack(entry, vars)} `;
  const phrase = text.includes(` ${q} `) || (words.length > 1 && text.includes(q));
  const hits = words.filter((w) => text.includes(` ${w}`)).length;
  let score = 0;
  if (phrase) score = 100 + Math.min(words.length, 20);
  else if (hits === words.length) score = 60 + hits;
  else if (words.length > 2 && hits / words.length >= 0.6) score = 20 + hits;
  if (score === 0) {
    const label = ` ${about(entry)} `;
    const labelHits = words.filter((w) => label.includes(` ${w}`)).length;
    if (labelHits === words.length) score = 10 + labelHits;
  }
  return score > 0 ? { entry, score, phrase } : null;
}

/** The best matches for a typed line, best first, at most TOP. Ties keep the specs' own order. */
export function findWords(entries: readonly WordEntry[], query: string, vars: PageVars): Match[] {
  const found: Match[] = [];
  for (const entry of entries) {
    const m = scoreEntry(entry, query, vars);
    if (m) found.push(m);
  }
  return found.map((m, i) => ({ m, i })).sort((a, b) => b.m.score - a.m.score || a.i - b.i).slice(0, TOP).map(({ m }) => m);
}

/** The one match that opens at once as its card: the only entry that holds the whole typed line. */
export function onlyPhrase(matches: readonly Match[]): Match | null {
  const phrases = matches.filter((m) => m.phrase);
  return phrases.length === 1 ? phrases[0] : null;
}
