import { i18n } from "@lingui/core";

function listOf(items: readonly string[], type: "conjunction" | "disjunction", glue: string): string {
  try {
    return new Intl.ListFormat(i18n.locale || "en", { style: "long", type }).format(items);
  } catch {
    return items.join(glue);
  }
}

/**
 * "a, b and c" in the active language ("a, b y c" in Spanish). Call it inside render
 * so a language switch redraws. An engine without Intl.ListFormat keeps the commas.
 */
export function andList(items: readonly string[]): string {
  return listOf(items, "conjunction", ", ");
}

/** "a, b or c" in the active language ("a, b o c" in Spanish). Same rules as `andList`. */
export function orList(items: readonly string[]): string {
  return listOf(items, "disjunction", ", ");
}
