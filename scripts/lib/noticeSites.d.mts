export type PartKind = "absent" | "static" | "template" | "opaque" | "complex";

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
}

export type WordsRead =
  | { ok: true; key: string | null; keySrc: string | null; params: Array<{ name: string; expr: string }>; start: number; end: number }
  | { ok: false; why: string };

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
