/**
 * THE DOORS INTO CROWDPOOLING (MEMBER-9; Q25 and R27: a lot-taking co-founder is the village's Founding Seeder;
 * research REC-02).
 *
 * With the crowdpool module on, the Portal's "Becoming a Founding Seeder" and "A home here" reasons, and the /roles
 * seeder tile, lead to /crowdpool. With it off, every door is exactly what it was.
 */
import type { Interest } from "@shared/entrance";
import type { ClientModule } from "@/modules/ModuleProvider";

export const CROWDPOOL_HOME = "/crowdpool";

/** The Portal reasons that mean "I want to live here", which crowdpooling by lots answers. */
export const CROWDPOOL_REASONS: readonly Interest[] = ["seeder", "home"];

/** On means present and not off. A catalog that failed to load is not a yes here: the doors stay as they were. */
export function crowdpoolIsOn(m: Pick<ClientModule, "lifecycle"> | undefined): boolean {
  return !!m && m.lifecycle !== "off";
}

/**
 * Where the Portal sends someone once they are in. A visitor who asked for a page keeps it (`/roles` lands on
 * `/roles`); one who came in at the front door and gave a living-here reason goes to crowdpooling, while it is on.
 */
export function portalDestination(dest: string, interest: Interest | null, on: boolean): string {
  if (!on || interest === null || !CROWDPOOL_REASONS.includes(interest)) return dest;
  return dest === "/" ? CROWDPOOL_HOME : dest;
}
