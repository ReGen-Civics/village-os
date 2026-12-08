/**
 * WHO IS READING, AS A MODULE'S LIFECYCLE SEES THEM, for reads that mix several modules' rows into one
 * answer (the Pulse, a member's profile inventory). A route that serves one module mounts behind
 * `requireModule` and needs none of this.
 *
 * The rule (the lead, 7 Dec 2026): a visitor reaches a non-core module only while it is `public`; a
 * signed-in member while it is `members` or `public`; an admin from `preview` up. These are the rungs
 * `requireModule` (server/lib/modules.ts) already uses, so a row mixed into a wider answer is shown to
 * exactly the readers the module's own routes would serve. Core modules are always public.
 */
import { LIFECYCLE_RANK, MODULES, MODULES_BY_ID, type ModuleLifecycle } from "../../shared/modules";
import type { Inventory } from "../../shared/profileInventory";
import { effectiveLifecycle } from "./modules";

export type ModuleReader = "visitor" | "member" | "admin";

/** The narrowest lifecycle that lets each reader in. */
const REACH: Record<ModuleReader, ModuleLifecycle> = { visitor: "public", member: "members", admin: "preview" };

/** Whether this reader reaches this module now. An id that names no module is nobody's to hide. */
export function readerReaches(reader: ModuleReader, moduleId: string, lifecycleOf: (id: string) => ModuleLifecycle = effectiveLifecycle): boolean {
  const def = MODULES_BY_ID[moduleId];
  if (!def || def.core) return true;
  return LIFECYCLE_RANK[lifecycleOf(moduleId)] >= LIFECYCLE_RANK[REACH[reader]];
}

/** Every non-core module this reader does not reach now. */
export function modulesHiddenFrom(reader: ModuleReader, lifecycleOf: (id: string) => ModuleLifecycle = effectiveLifecycle): string[] {
  return MODULES.filter((m) => !readerReaches(reader, m.id, lifecycleOf)).map((m) => m.id);
}

/**
 * A member's inventory as another reader may see it: loans only while the reader reaches the library,
 * stays only while they reach stays. Reservations belong to no module and are left as they are.
 */
export function inventoryFor(inv: Inventory, reader: ModuleReader, lifecycleOf: (id: string) => ModuleLifecycle = effectiveLifecycle): Inventory {
  return {
    ...inv,
    loans: readerReaches(reader, "library", lifecycleOf) ? inv.loans : [],
    stays: readerReaches(reader, "stays", lifecycleOf) ? inv.stays : [],
  };
}
