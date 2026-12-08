import { useLingui } from "@lingui/react/macro";

/**
 * Draws the calling component again when the reader changes language.
 *
 * For a component whose words come from `i18n._(descriptor)` in a table or a
 * helper at module scope, with no `t` of its own to use: a component that
 * reads `useLingui()` re-renders on a language switch, one that does not would
 * keep the old words until something else redrew it.
 */
export function useLocaleRerender(): string {
  const { i18n } = useLingui();
  return i18n.locale;
}
