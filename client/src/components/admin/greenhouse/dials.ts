/**
 * THE ONE LIST OF EVERY DIAL, and the two ways to find one (design GREENHOUSE.md, 2.6 and step 5 of 5.3).
 *
 * The list is what `GET /api/admin/variables` sends: every dial in the registry, owned by a module or not, core
 * modules' included. Nothing here drops a dial, and nothing here types how many there are: every count is read from
 * the answer on the day it is drawn.
 *
 *   BY PLAIN QUESTION  the admin search's own scorer (`scoreEntry` over `dialEntry`, shared/adminSearch.ts), with the
 *                      owning modules' names added as words, so "how many vouches does joining take" finds the dial
 *                      whose label names vouches, wherever it lives.
 *   BY KIND            the registry's categories, by their exact names and in the order the server sends them, with
 *                      the Connector first (`orderCategories`); and the modules that own dials.
 *
 * Pure: no I/O, no clock.
 */
import { dialEntry, scoreEntry } from "@shared/adminSearch";

/** The categories the list puts first, in this order (the lead, 11 Nov 2026). The rest keep the order the server sent. */
// i18n-ok: a category key the server sends and the sort compares against; the heading that shows it is drawn from the server's own label
export const FIRST_CATEGORIES: readonly string[] = ["Connector"];

export function orderCategories<T>(entries: Array<[string, T]>): Array<[string, T]> {
  const rank = (c: string) => {
    const i = FIRST_CATEGORIES.indexOf(c);
    return i === -1 ? FIRST_CATEGORIES.length : i;
  };
  return entries
    .map((e, i) => ({ e, i }))
    .sort((a, b) => rank(a.e[0]) - rank(b.e[0]) || a.i - b.i)
    .map((x) => x.e);
}

/** One dial as the variables route sends it. */
export interface DialRow {
  key: string;
  label: string;
  description?: string;
  category: string;
  type: string;
  value: string;
  default: string;
  isDefault?: boolean;
  min?: number;
  max?: number;
  unit?: string;
  choices?: { value: string; label: string; hint?: string }[];
  /** "roleIds": the value names roles from the org chart by id, shown by name (shared/roleIdsValue.ts). */
  valueKind?: "roleIds";
  ring?: string;
  applyTiming?: string;
  movedToSecret?: string;
  /** The modules whose cards this dial belongs on. Empty: no module owns it. */
  modules?: string[];
  /** routine, structural or constitutional: which vote changes it (absent means routine). */
  criticality?: string;
  /**
   * Who may change it, for this reader, as the save itself decides (`dialWritePath`, server/lib/dialWrite.ts). Absent on
   * an older server, where the card falls back to what it can know without the server (interimPath).
   */
  path?: "held" | "deployment" | "village" | "yours-until-launch" | "yours";
}

export interface VariablesAnswer {
  categories?: { name: string; variables: DialRow[] }[];
  moduleSettings?: { id: string; name: string; core?: boolean; keys: string[] }[];
}

/** Every dial in the answer, once each, in the order the server sent them. */
export function flattenDials(answer: VariablesAnswer | null | undefined): DialRow[] {
  const seen = new Set<string>();
  const out: DialRow[] = [];
  for (const c of answer?.categories ?? []) {
    for (const v of c.variables ?? []) {
      if (seen.has(v.key)) continue;
      seen.add(v.key);
      out.push(v);
    }
  }
  return out;
}

/** The dials by category, the Connector first, each category in the server's order. */
export function dialsByKind(dials: readonly DialRow[]): Array<[string, DialRow[]]> {
  const by: Record<string, DialRow[]> = {};
  for (const d of dials) (by[d.category] ??= []).push(d);
  return orderCategories(Object.entries(by));
}

/** The modules that own dials, with how many each owns, in the server's order. */
export function dialsByModule(answer: VariablesAnswer | null | undefined): { id: string; name: string; count: number }[] {
  return (answer?.moduleSettings ?? []).filter((m) => m.keys.length > 0).map((m) => ({ id: m.id, name: m.name, count: m.keys.length }));
}

/** The words a dial is found by: its label, key, category and description, the names of the modules that own it, and what it can be set to. */
export function dialSearchEntry(d: DialRow, moduleNames: ReadonlyMap<string, string>) {
  const e = dialEntry(d);
  const owners = (d.modules ?? []).map((id) => moduleNames.get(id) ?? id);
  return { ...e, synonyms: [...e.synonyms, ...owners, ...(d.choices ?? []).map((c) => c.label)] };
}

/**
 * The dials that answer a question, best first. A dial answers when it scores at least half of the best answer's
 * score, so a question with one plain match does not trail every dial that shares a small word with it.
 */
export function findDials(query: string, dials: readonly DialRow[], moduleNames: ReadonlyMap<string, string> = new Map()): DialRow[] {
  if (!query.trim()) return [];
  const scored = dials
    .map((d, i) => ({ d, i, n: scoreEntry(query, dialSearchEntry(d, moduleNames)) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i);
  const best = scored[0]?.n ?? 0;
  return scored.filter((x) => x.n * 2 >= best).map((x) => x.d);
}

/** What a dial's path line says until the server sends `path` (design 2.8, "Until Q2 lands"). */
export type InterimPath = "host" | "founders" | "binds" | "said-on-save";

/** Every line a card can say about who may change it. */
export type CardPath = InterimPath | "yours" | "village" | "held";

/**
 * The card's line: the server's own `path` (read and write never disagree), else the interim reading. A dial sealed
 * where the village is hosted says so whatever the reader may do.
 */
export function cardPath(d: DialRow, opts: { launched: boolean | null; isMetaSetting: (key: string) => boolean }): CardPath {
  if (d.movedToSecret) return "host";
  switch (d.path) {
    case "yours":
      return "yours";
    case "yours-until-launch":
      return "binds";
    case "village":
      return "village";
    case "held":
      return "held";
    case "deployment":
      return "host";
    default:
      return interimPath(d, opts);
  }
}

/**
 * The path line from facts the client already has, never a copy of the server's lists: the host's settings from
 * `movedToSecret`, the founders' ring from `ring`, and the vote rule dials `isMetaSetting` names, before the start.
 * Everything else says who may change it when the person saves.
 */
export function interimPath(d: DialRow, opts: { launched: boolean | null; isMetaSetting: (key: string) => boolean }): InterimPath {
  if (d.movedToSecret) return "host";
  if (opts.launched === false && d.ring === "founder") return "founders";
  if (opts.launched === false && opts.isMetaSetting(d.key)) return "binds";
  return "said-on-save";
}

/** The dials changed and not saved yet. */
export function changedDials(dials: readonly DialRow[], drafts: Readonly<Record<string, string>>): DialRow[] {
  return dials.filter((d) => drafts[d.key] !== undefined && drafts[d.key] !== d.value);
}
