/**
 * WHO IS READING, AS A MODULE'S LIFECYCLE SEES THEM, for reads that mix several modules' rows into one
 * answer (the Pulse, a member's profile inventory). A route that serves one module mounts behind
 * `requireModule` and needs none of this.
 *
 * The rule (the lead, 7 Dec 2026): a visitor reaches a non-core module only while it is `public`; a
 * signed-in member while it is `members` or `public`; an admin from `preview` up. These are the rungs
 * `requireModule` (server/lib/modules.ts) already uses, so a row mixed into a wider answer is shown to
 * exactly the readers the module's own routes would serve. Core modules are always public.
 *
 * The visitor's rung IS `openToVisitors` (server/lib/visitorDoors.ts), the one check every visitor door
 * asks, so a mixed read and a visitor door can never disagree about what a visitor reaches.
 */
import { LIFECYCLE_RANK, MODULES, MODULES_BY_ID, type ModuleLifecycle } from "../../shared/modules";
import type { Inventory } from "../../shared/profileInventory";
import { effectiveLifecycle } from "./modules";
import { openToVisitors } from "./visitorDoors";

export type ModuleReader = "visitor" | "member" | "admin";

/** The narrowest lifecycle that lets a signed-in reader in; a visitor asks the visitor doors' own check. */
const REACH: Record<Exclude<ModuleReader, "visitor">, ModuleLifecycle> = { member: "members", admin: "preview" };

/** Whether this reader reaches this module now. An id that names no module is nobody's to hide. */
export function readerReaches(reader: ModuleReader, moduleId: string): boolean {
  const def = MODULES_BY_ID[moduleId];
  if (!def || def.core) return true;
  if (reader === "visitor") return openToVisitors(moduleId);
  return LIFECYCLE_RANK[effectiveLifecycle(moduleId)] >= LIFECYCLE_RANK[REACH[reader]];
}

/** Every non-core module this reader does not reach now. */
export function modulesHiddenFrom(reader: ModuleReader): string[] {
  return MODULES.filter((m) => !readerReaches(reader, m.id)).map((m) => m.id);
}

/**
 * A member's inventory as another reader may see it: loans only while the reader reaches the library,
 * stays only while they reach stays. Reservations belong to no module and are left as they are.
 */
export function inventoryFor(inv: Inventory, reader: ModuleReader): Inventory {
  return {
    ...inv,
    loans: readerReaches(reader, "library") ? inv.loans : [],
    stays: readerReaches(reader, "stays") ? inv.stays : [],
  };
}
