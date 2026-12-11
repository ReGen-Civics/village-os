/**
 * THE EMAIL WORDS THAT ARE READ FROM TABLES, NOT FROM SOURCE (the email-words work, PR 1; docs/I18N.md, "Email words").
 *
 * The gate (server/lib/comms/emailWords.gate.test.ts) reads most email text with a parser. The default templates and the footer's
 * reason lines are tables, so it reads them as tables: one pending entry per default key that has no Spanish yet
 * (`shared/comms/defaults/templatesEs.ts`), and one per reason line with no Spanish in the frame table (`shared/comms/frameWords.ts`, which has all twelve since PR 2). A key that gains Spanish leaves the list; a new default key, or a new
 * reason line, with no Spanish is a new English-only email and fails the gate by name until it is listed or translated.
 *
 * A fork's own path gets generic words per step (`genericPathTemplate`); they stand under `path.<custom>.<step>` here, one entry each.
 */
import { DEFAULT_TEMPLATES, PATH_STEP_KEYS, WHY_YOU_GOT_THIS } from "../../../shared/comms/defaults/templates";
import { ES_TEMPLATES } from "../../../shared/comms/defaults/templatesEs";
import { FRAME_WORDS } from "../../../shared/comms/frameWords";

export const TEMPLATE_PSEUDO_FILE = "(default templates)";
export const WHY_PSEUDO_FILE = "(footer reason lines)";

/** The pending entries a tree's tables hold: names only, sorted. `es` and `esWhy` are the Spanish tables (the platform's by default). */
export function registryEntries(
  es: Readonly<Record<string, unknown>> = ES_TEMPLATES,
  esWhy: Readonly<Record<string, unknown>> = FRAME_WORDS.es.why,
): Record<string, string[]> {
  const keys = [...DEFAULT_TEMPLATES.map((t) => t.key), ...PATH_STEP_KEYS.map((s) => `path.<custom>.${s}`)];
  return {
    [TEMPLATE_PSEUDO_FILE]: keys.filter((k) => !Object.prototype.hasOwnProperty.call(es, k)).sort(),
    [WHY_PSEUDO_FILE]: Object.keys(WHY_YOU_GOT_THIS).filter((k) => !Object.prototype.hasOwnProperty.call(esWhy, k)).sort(),
  };
}
