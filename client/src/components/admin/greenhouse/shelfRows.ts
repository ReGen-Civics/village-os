/**
 * THE SHELF IN FOUR ROWS, the count line and the Next card's choice (design GREENHOUSE.md, 2.3 and step 3 of 5.3).
 *
 * Every module is in exactly one row, read from what the catalog and the steward's rows already say:
 *
 *   running   core, or on for members or for everyone
 *   preview   on for the people who run the village only
 *   needs     off, and a required setup answer is missing ("under scaffolding": chosen and waiting on answers before
 *             it can run here, the overseer's reading of Q7; no list of unbuilt modules exists, so none is invented)
 *   resting   built and ready, and off
 *
 * Inside a row the catalog's order is kept, which is the order of MODULES, so no row reads as a ranking. The count line
 * counts modules, never people. Pure: no I/O, no clock.
 */
import type { ModuleReadiness } from "@shared/modules";

export type ShelfRow = "running" | "preview" | "needs" | "resting";
export const SHELF_ROWS: readonly ShelfRow[] = ["running", "preview", "needs", "resting"];

/** What the shelf reads about one module: the catalog's row, with the steward's readiness where it is known. */
export interface ShelfModule {
  id: string;
  name: string;
  core: boolean;
  setup: string;
  /** The lifecycle the village set, as the catalog tells a steward. */
  lifecycle?: string;
  /** Whether it is on in this village, as the catalog tells any signed-in reader. */
  on?: boolean;
  /** The readiness answer from /api/admin/modules, where setup is not none. */
  ready?: ModuleReadiness | null;
}

const lifecycleOf = (m: ShelfModule): string => m.lifecycle ?? (m.on ? "members" : "off");

/** Whether a required answer is still missing. */
export const missesAnAnswer = (m: ShelfModule): boolean => m.setup === "required" && !!m.ready && !m.ready.ready;

/** The one row a module sits in. */
export function shelfRowOf(m: ShelfModule): ShelfRow {
  if (m.core) return "running";
  const lc = lifecycleOf(m);
  if (lc === "members" || lc === "public") return "running";
  if (lc === "preview") return "preview";
  return missesAnAnswer(m) ? "needs" : "resting";
}

/** The four rows, each in the catalog's order. */
export function shelfRows<T extends ShelfModule>(modules: readonly T[]): Record<ShelfRow, T[]> {
  const out: Record<ShelfRow, T[]> = { running: [], preview: [], needs: [], resting: [] };
  for (const m of modules) out[shelfRowOf(m)].push(m);
  return out;
}

/** How many modules sit in each row: the count line's numbers. */
export function shelfCounts(modules: readonly ShelfModule[]): Record<ShelfRow, number> {
  const rows = shelfRows(modules);
  return { running: rows.running.length, preview: rows.preview.length, needs: rows.needs.length, resting: rows.resting.length };
}

/** The Greenhouse's real next act, when there is one. */
export type NextAct =
  | { kind: "go-live"; module: ShelfModule }
  | { kind: "answer"; module: ShelfModule; need: string };

/**
 * The Next card's act, in the design's order: a module in preview whose setup is complete (its go live choice), then a
 * module that is on and still misses a required answer. A passed dial change waiting to be applied comes third once
 * the Greenhouse reads proposals (step 7); until then it is not offered here. None of these: no card, nothing glows.
 */
export function nextAct(modules: readonly ShelfModule[]): NextAct | null {
  const live = modules.find((m) => !m.core && lifecycleOf(m) === "preview" && (m.setup !== "required" || !!m.ready?.ready));
  if (live) return { kind: "go-live", module: live };
  const answer = modules.find((m) => !m.core && lifecycleOf(m) !== "off" && missesAnAnswer(m));
  if (answer?.ready) return { kind: "answer", module: answer, need: answer.ready.hint };
  return null;
}
