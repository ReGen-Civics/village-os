export interface ProseLiteral {
  line: number;
  text: string;
  entry: string;
}
export interface Scope {
  note?: string;
  recipient: Record<string, Record<string, string[] | null>>;
  adminOnly?: Record<string, string>;
  alreadyBilingual?: Record<string, string>;
  notEmailText?: Record<string, string>;
}
export interface Measured {
  /** Per file (or table): entry text to count. */
  entries: Record<string, Record<string, number>>;
  /** Per file (or table): its family. */
  family: Record<string, string>;
  /** Producers on no list that hold English-only literals. */
  unlisted: Array<{ file: string; signal: string; count: number; first: string }>;
  problems: string[];
}
export interface PendingBaseline {
  note?: string;
  total: number;
  files: Record<string, Record<string, number>>;
}
export function readableText(raw: string): string;
export function looksLikeEmailProse(raw: string): boolean;
export function entryOf(raw: string): string;
export function emailProse(text: string, fileName?: string): ProseLiteral[];
export function emailProseIn(text: string, fileName: string, only: string[] | null): { prose: ProseLiteral[]; missing: string[] };
export function declaredNames(text: string, fileName?: string): Set<string>;
export function countEntries(prose: ProseLiteral[]): Record<string, number>;
export function producerSignal(text: string): string | null;
export function sourceFilesOf(root: string): string[];
export function familiesOf(scope: Scope): string[];
export function placesOf(scope: Scope): Map<string, string[]>;
export function measureTree(root: string, scope: Scope, registry?: Record<string, string[]>, files?: string[], read?: (rel: string) => string): Measured;
export function gateProblems(measured: Measured, baseline: PendingBaseline): string[];
export function baselineOf(measured: Measured, note: string): PendingBaseline;
export function familyTotals(measured: Measured): Record<string, number>;
