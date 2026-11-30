/**
 * A CHOICE'S SAVED VALUE, READ THE WAY THE DIAL NOW SPELLS IT.
 *
 * A dial that began as On or Off and later became a choice (`platform.admin_guide_dock`, #1978: auto | true | false)
 * may still hold what a village saved before: "1" or "0", a boolean, "TRUE". Those are answers, and a saved answer wins,
 * so they read as the choice they name ("1" is "true", "0" is "false"), here, once, for the server's rule and the
 * form alike. A value that is already one of the choices is returned as it is; anything else is returned unchanged.
 *
 * Tiny and dependency free on purpose: the client's dial forms read it, and the registry (gameVariables.ts) is far too
 * large to put in their download for a few lines.
 */
export function legacyChoice(choices: ReadonlyArray<{ value: string }> | null | undefined, raw: unknown): string {
  const s = raw === null || raw === undefined ? "" : String(raw);
  const list = choices ?? [];
  const has = (v: string) => list.some((c) => c.value === v);
  if (has(s)) return s;
  const lower = s.trim().toLowerCase();
  const named = lower === "1" || lower === "true" ? "true" : lower === "0" || lower === "false" ? "false" : null;
  return named && has(named) ? named : s;
}
