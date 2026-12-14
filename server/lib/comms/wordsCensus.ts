/**
 * A COUNT OF WHICH EMAIL WORDS A VILLAGE HAS CHANGED (the email-words work, PR 1; docs/I18N.md, "Email words").
 *
 * A platform translation reaches a recipient only where a village's words are still the platform default
 * (`isUneditedDefault`, server/lib/comms/uneditedDefault.ts). How many villages' keys that is, and how many read as English
 * by design, is a number somebody has to read from the database. This counts, per template key, the live row a village holds:
 *
 *   platform        the village holds no row: it sends the platform default, so a translation reaches it.
 *   unedited        a row whose subject, preheader and body equal the CURRENT default byte for byte: a translation reaches it.
 *   adopted_older   a row that differs from the current default, was never touched by a person (`edited_by` empty) and came
 *                   from a platform version OLDER than the current one: an adopted copy of an older default. It reads as edited,
 *                   so it stays in English by design.
 *   edited          any other row that differs: the village's own text. It is sent as written, always.
 *   no_default      a row for a key the platform has no default for (a village's own key).
 *
 * THE LIMIT, said plainly: `adopted_older` is a reading of provenance, not of text. The platform keeps no copy of its older
 * defaults, so the count cannot compare a row with them. A row an editor saved, or an older default a person adopted with the
 * "Use the platform's words" button (`edited_by` is their id), counts as `edited`; a row restored from an older adopted version
 * counts as `adopted_older`. Both end up English; the count says why, to the nearest honest reading.
 *
 * READ ONLY: one `SELECT` through the repo's `liveTemplateRows`, nothing written. `scripts/comms-words-census.ts` runs it
 * against a database and prints the table.
 */
import type { Pool } from "mysql2/promise";
import { DEFAULT_TEMPLATES, platformTemplate, type DefaultTemplate } from "../../../shared/comms/defaults/templates";
import { liveTemplateRows, type TemplateRow } from "../../repos/commsTemplates";
import { isUneditedDefault } from "./uneditedDefault";

export const WORDS_STATES = ["platform", "unedited", "adopted_older", "edited", "no_default"] as const;
export type WordsState = (typeof WORDS_STATES)[number];

/** The state of one live row against the key's current default (null when the platform has none). */
export function classifyLiveWords(row: Pick<TemplateRow, "subject" | "preheader" | "bodyMd" | "platformVersion" | "editedBy">, def: DefaultTemplate | null): Exclude<WordsState, "platform"> {
  if (!def) return "no_default";
  if (isUneditedDefault(row, def)) return "unedited";
  if (row.editedBy === null && row.platformVersion !== null && row.platformVersion < def.version) return "adopted_older";
  return "edited";
}

export interface WordsCensus {
  /** Per key: the state of what a recipient is sent. Every default key is here, whether or not the village holds a row. */
  byKey: Record<string, WordsState>;
  /** How many keys are in each state. */
  totals: Record<WordsState, number>;
  /** Keys the village holds live rows for. */
  rows: number;
}

/** The census of a list of live rows, against `defaultFor` (the platform's current defaults by default). Pure. */
export function censusOf(rows: readonly TemplateRow[], defaultFor: (key: string) => DefaultTemplate | null = platformTemplate): WordsCensus {
  const live = new Map(rows.map((r) => [r.templateKey, r]));
  const keys = new Set<string>([...DEFAULT_TEMPLATES.map((t) => t.key), ...Array.from(live.keys())]);
  const byKey: Record<string, WordsState> = {};
  for (const key of Array.from(keys).sort()) {
    const row = live.get(key);
    byKey[key] = row ? classifyLiveWords(row, defaultFor(key)) : "platform";
  }
  const totals = Object.fromEntries(WORDS_STATES.map((s) => [s, 0])) as Record<WordsState, number>;
  for (const state of Object.values(byKey)) totals[state] += 1;
  return { byKey, totals, rows: rows.length };
}

/** The census of a database: its live `comms_templates` rows against the current defaults. Reads only. */
export async function censusWords(pool: Pool): Promise<WordsCensus> {
  return censusOf(await liveTemplateRows(pool));
}
