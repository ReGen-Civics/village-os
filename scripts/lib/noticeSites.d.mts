/** "loose" appears only on a branch's leaf (`tree`): a template whose expressions are not all simple but hold no English. */
export type PartKind = "absent" | "static" | "template" | "opaque" | "complex" | "loose";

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
  /** For a BODY that is a name for a same-file const of English: that const's own part, which the gate reads when the key carries a body. */
  resolved?: Part;
  /** The part's branches: a ternary is an `if` node, anything else one leaf (a trailing `.slice(0, N)` looked through). */
  tree: PartTree;
}

export type PartTree = { kind: "leaf"; src: string; part: Omit<Part, "tree"> } | { kind: "if"; cond: string; yes: PartTree; no: PartTree };

export interface WordsLeafRead {
  key: string | null;
  keySrc: string | null;
  params: Array<{ name: string; expr: string }>;
}
export type WordsTree = ({ kind: "leaf" } & WordsLeafRead) | { kind: "if"; cond: string; yes: WordsTree; no: WordsTree };

export type WordsRead =
  | { ok: true; passthrough?: boolean; conditional?: boolean; key: string | null; keySrc: string | null; params: Array<{ name: string; expr: string }>; tree: WordsTree; start: number; end: number }
  | { ok: false; why: string };

export interface NoticeSite {
  rel: string;
  line: number;
  shape: "object" | "roll" | "admins" | "wrapped";
  start: number;
  end: number;
  type: string | null;
  typeSrc: string;
  title: Part;
  body: Part;
  words: WordsRead | null;
  titleSrc: string;
  lastProp: { end: number; ownLine: boolean; indent: string } | null;
  /** A function that tells a notice for its callers: its title and body are parameters and its `words` is its last parameter, handed on (see wrapperOf). */
  wrapper?: { name: string; titleIdx: number; bodyIdx: number; wordsIdx: number; paramSpan: [number, number] } | null;
  /** A call of a wrapper, read as a producer: which wrapper, and where its `words` argument stands. */
  wrapped?: { name: string; wordsIdx: number };
}

export const PURE_CALLS: Set<string>;
export function isSimple(node: unknown): boolean;
export function isPureCondition(node: unknown): boolean;
export function isPureConditionText(text: string): boolean;
export function partOf(node: unknown, sf: unknown, foldDull?: boolean): Part;
export function treeOf(node: unknown, sf: unknown, foldDull?: boolean): PartTree;
export function scanNoticeSites(text: string, rel: string): { sites: NoticeSite[]; sf: unknown };
export function messageOf(part: Omit<Part, "tree">, nameOfExpr: (expr: string) => string | undefined): string | null;
export function renderPart(part: Omit<Part, "tree">, nameOfExpr: (expr: string) => string | undefined, sample: (name: string) => string): string;
export function sourceFiles(fs: unknown, path: unknown, dir: string, out?: string[]): string[];
export function unseenCalls(text: string, rel: string): Array<{ rel: string; line: number; callee: string; src: string }>;
export function pendingName(site: NoticeSite): string;
export function pendingOf(sites: NoticeSite[]): Record<string, Record<string, number>>;
