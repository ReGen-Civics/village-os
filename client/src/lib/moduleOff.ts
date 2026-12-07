/**
 * A MODULE THAT IS OFF, SAID AS THE DESIGN SAYS IT (TOWER.md 2.10 "Comms module off", STORE.md: a room whose module is
 * off). A route behind `requireModule` answers 404 `{ error: "module_disabled", module: <id> }` (server/lib/modules.ts).
 * That is a state of the village, never a failure, and its code is never shown to a person: the page says "This opens
 * when <module> is on." with one door to the module's leaf in the Greenhouse (`?tab=modules&module=<id>`, the address
 * the Greenhouse serves in the garden and the old Module library tab serves outside it).
 *
 * One helper for the Store and the Tower's mail rooms, so both say it the same way.
 */
export const MODULE_DISABLED = "module_disabled";

/**
 * Whether an answer says its module is off, and which: the module's id, "" when the answer names none, null when the
 * answer is something else. `code` is the server's `error` (or the words a caller kept from it). PURE.
 */
export function moduleOffOf(code: string | null | undefined, module?: string | null, fallback = ""): string | null {
  if ((code ?? "").trim() !== MODULE_DISABLED) return null;
  return (module ?? "").trim() || fallback;
}

/** The address of a module's leaf, or of the whole shelf when no module is named. PURE. */
export function moduleLeafHref(module: string): string {
  return module ? `/admin?tab=modules&module=${encodeURIComponent(module)}` : "/admin?tab=modules";
}
