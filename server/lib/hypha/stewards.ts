/**
 * WHO ELSE COULD DO THIS. Some acts on the bridge are never done by a person
 * for themselves while somebody else here could do them, so the village has to
 * know who that is. The one gate answers for each person, which is why this list
 * and the door itself can never disagree.
 */
import { hasCapability, type Capability } from "../../../shared/capabilities";
import type { AppDeps } from "../appDeps";

export type StewardDeps = Pick<AppDeps, "capabilityCtx" | "members"> & { liveHoldersOf(capability: string): Promise<string[]> };

/** Every member who may use this key today, admins included. */
export async function everybodyWhoMay(deps: StewardDeps, key: Capability): Promise<string[]> {
  const ids = new Set(await deps.liveHoldersOf(key));
  for (const u of await deps.members.all()) if (u.role === "admin" || u.role === "founder") ids.add(String(u.id));
  const able: string[] = [];
  for (const id of Array.from(ids)) {
    const user = await deps.members.byId(id);
    if (user && hasCapability(key, await deps.capabilityCtx(user))) able.push(id);
  }
  return able;
}
