/**
 * WHICH PLACES OF THE GARDEN A PERSON MAY ACT IN, AND WHO HOLDS EACH (Rye, 28 Nov 2026).
 *
 * The garden opens for people who hold some powers and are not admins, showing only the places their powers cover
 * ("Yes"). A place they hold no power in is drawn closed, with the line that names who does hold it, role first and
 * the people in brackets, and a gap where it is held only by default ("with stewards holding all powers, until they
 * pass them off").
 *
 * Both answers are COMPUTED from the registry of acts (shared/adminActs.ts): a place opens for a person when at
 * least one act there has a power that person passes. Nothing is listed by hand. Who holds which power is handed in,
 * from the platform's one answer to "who holds this power"; this file never reads a database and never decides
 * access. Every route keeps its own door.
 *
 * Pure: no I/O, no clock.
 */
import { ADMIN_ACTS, type AdminAct, type AdminPlace } from "./adminActs";
import { ADMIN_PLACES } from "./adminTabs";

/** What the registry needs to know about a person: the one gate's answer for a power, and the plain roles. */
export interface PlaceReader {
  isAdmin: boolean;
  isFounder: boolean;
  /** The one capability gate's answer for this person (shared/capabilities.ts), or the held-power answer it reads. */
  passes(power: string): boolean;
}

/** The powers an act's door names that a holder may pass by: its own power when it is a capability, its holder, and the others it asks for. */
function actPowers(a: AdminAct): string[] {
  const own = a.power === "admin" || a.power === "founder" || a.power === "member" || a.power === "signed-in" || a.power === "anyone" ? [] : [a.power];
  return [...own, ...(a.holder ? [a.holder] : []), ...((a.also ?? []) as readonly string[])];
}

/** Whether this person may do an act, as its own door describes it. Member-side acts never open a place. */
export function mayDoAct(a: AdminAct, r: PlaceReader): boolean {
  if (a.power === "member" || a.power === "signed-in" || a.power === "anyone") return false;
  if (r.isAdmin && a.power !== "founder") return true;
  if (a.power === "founder") return r.isFounder;
  if (a.power === "admin") return !!a.holder && r.passes(a.holder);
  return actPowers(a).some((p) => r.passes(p));
}

/** The places that hold at least one act this person may do, in the grounds' order. */
export function placesFor(r: PlaceReader, acts: readonly AdminAct[] = ADMIN_ACTS): AdminPlace[] {
  const open = new Set<AdminPlace>();
  for (const a of acts) if (!open.has(a.place) && mayDoAct(a, r)) open.add(a.place);
  return ADMIN_PLACES.filter((p) => open.has(p));
}

/** The powers a place's acts open by, each once. */
export function powersOf(place: AdminPlace, acts: readonly AdminAct[] = ADMIN_ACTS): string[] {
  const out = new Set<string>();
  for (const a of acts) if (a.place === place) for (const p of actPowers(a)) out.add(p);
  return Array.from(out).sort();
}

/** One holding of one power, as the platform's "who holds this power" answer gives it. */
export interface PowerHolding {
  power: string;
  /** The role that carries it: "Treasurer", "Steward". */
  role: string;
  /** The people seated in that role, by the names the village shows. */
  people: readonly string[];
  /** Held only because founders or stewards hold every power until they pass it on. */
  byDefault: boolean;
}

/** Who holds a place: its roles with their people, and whether it is held by default alone. */
export interface PlaceHolders {
  /** The roles that hold it by name first, then the founding ones that look after the rest of it (`byDefault`). */
  roles: Array<{ role: string; people: string[]; byDefault: boolean }>;
  /** True when no holding of any of the place's powers names it outright: the place is held by default, which is a gap. */
  byDefaultOnly: boolean;
}

/**
 * Who holds a place, from the holdings handed in: each role and each person once, the roles that hold it by name first
 * in the order they appear, then the founding ones. A role that holds any of it by name is said by name.
 */
export function holdersOf(place: AdminPlace, holdings: readonly PowerHolding[], acts: readonly AdminAct[] = ADMIN_ACTS): PlaceHolders {
  const powers = new Set(powersOf(place, acts));
  const mine = holdings.filter((h) => powers.has(h.power));
  const roles: PlaceHolders["roles"] = [];
  for (const h of mine) {
    let row = roles.find((x) => x.role === h.role);
    if (!row) roles.push((row = { role: h.role, people: [], byDefault: h.byDefault }));
    if (!h.byDefault) row.byDefault = false;
    for (const p of h.people) if (!row.people.includes(p)) row.people.push(p);
  }
  return { roles: [...roles.filter((r) => !r.byDefault), ...roles.filter((r) => r.byDefault)], byDefaultOnly: mine.every((h) => h.byDefault) };
}

/** One row of the platform's "who holds this power" answer (server/lib/villagePowers.ts), as this file reads it. */
export interface PowerRowHolders {
  capability: string;
  holders?: ReadonlyArray<{ role: string; people: readonly string[]; byDefault: boolean }>;
}

/**
 * Every place with who holds it, from the platform's own rows. `names` false leaves every person out and keeps the roles:
 * the reader may not read who sits in them (the circle card's rule).
 */
export function holdersByPlace(rows: readonly PowerRowHolders[], names: boolean): Record<AdminPlace, PlaceHolders> {
  const holdings: PowerHolding[] = rows.flatMap((r) => (r.holders ?? []).map((h) => ({ power: r.capability, role: h.role, people: names ? h.people : [], byDefault: h.byDefault })));
  return Object.fromEntries(ADMIN_PLACES.map((p) => [p, holdersOf(p, holdings)])) as Record<AdminPlace, PlaceHolders>;
}
