export type PartKind = "absent" | "static" | "template" | "opaque" | "complex" | "branches";

export interface Piece {
  lit?: string;
  expr?: string;
  node?: unknown;
}

export interface Part {
  kind: PartKind;
  /** The part's source text, whitespace folded. */
  src: string;
  why?: string;
  pieces?: Piece[];
  /** A title or body that branches (a condition and two arms): the condition's source text and the two arms, each a whole sentence. */
  cond?: string;
  arms?: [Part, Part];
}

/** One key and its values. */
export interface WordsLeaf {
  ok: true;
  key: string | null;
  keySrc: string | null;
  params: Array<{ name: string; expr: string }>;
  tree?: undefined;
}

/** Words that branch on a condition: one key per branch of a title or body that branches on the same condition. */
export interface WordsBranch {
  ok: true;
  tree: { cond: string; arms: [WordsRead, WordsRead] };
}

export type WordsRead = ((WordsLeaf | WordsBranch) & { start?: number; end?: number }) | { ok: false; why: string };

/** One whole sentence a producer's words stand for: its words, and the title and body it is held to. */
export interface NoticeCase {
  words: WordsLeaf;
  title: Part;
  body: Part;
}

export interface NoticeSite {
  rel: string;
  line: number;
  shape: "object" | "roll" | "admins";
  start: number;
  end: number;
  type: string | null;
  typeSrc: string;
  title: Part;
  body: Part;
  words: WordsRead | null;
  titleSrc: string;
  lastProp: { end: number; ownLine: boolean; indent: string } | null;
}

export function expandCases(site: NoticeSite): { cases: NoticeCase[]; problems: string[] };
export function isPureCondition(node: unknown): boolean;
export const PURE_CALLS: Set<string>;
export function isSimple(node: unknown): boolean;
export function partOf(node: unknown, sf: unknown): Part;
export function scanNoticeSites(text: string, rel: string): { sites: NoticeSite[]; sf: unknown };
export function messageOf(part: Part, nameOfExpr: (expr: string) => string | undefined): string | null;
export function renderPart(part: Part, nameOfExpr: (expr: string) => string | undefined, sample: (name: string) => string): string;
export function sourceFiles(fs: unknown, path: unknown, dir: string, out?: string[]): string[];
export function unseenCalls(text: string, rel: string): Array<{ rel: string; line: number; callee: string; src: string }>;
export function pendingName(site: NoticeSite): string;
export function pendingOf(sites: NoticeSite[]): Record<string, Record<string, number>>;
