/**
 * WHICH PLACE IN THE GARDEN EACH KIND OF DECISION LIGHTS (the lanterns on the grounds).
 *
 * The review list already counts every decision waiting on a person, kind by kind (shared/reviewInbox.ts, "the one
 * count"). A lantern on the grounds is that same count, split by the place the decision belongs to, so the lanterns
 * together add up to the one count and no place ever counts on its own.
 *
 * Keyed by the source union, so a new queue cannot be added to the list without a place: the compiler asks for it.
 * The places follow the plan's map of the ten places (the Hall holds review and proposals, the Gate people and
 * admissions, the Store money, the Tower messages, the Greenhouse what the village runs, the Fire a person's today).
 *
 * Pure: imported by the server's inbox route only, so it never reaches a member's chunk.
 */
import type { GardenPlaceKey } from "./gardenArt";
import type { InboxSource } from "./reviewInboxSources";
import { LANTERN_OF } from "./gardenLanternOf";
import { LISTED_NOT_COUNTED, orderInbox, type InboxItem } from "./reviewInbox";


/** The decisions waiting, by place: the one count's own rule (not listed-only, not blocked), split by LANTERN_OF. */
export function decisionsByPlace(all: readonly Pick<InboxItem, "source" | "blocked">[]): Partial<Record<GardenPlaceKey, number>> {
  const out: Partial<Record<GardenPlaceKey, number>> = {};
  for (const i of all) {
    if (LISTED_NOT_COUNTED.includes(i.source) || i.blocked) continue;
    const place = LANTERN_OF[i.source];
    out[place] = (out[place] ?? 0) + 1;
  }
  return out;
}

/**
 * Where each place's first waiting decision is decided, in the list's one order (what lapses first, then the oldest):
 * a lit place's door opens there, so the garden takes a person straight to the work its lantern counts.
 */
export function firstAtByPlace(all: readonly InboxItem[]): Partial<Record<GardenPlaceKey, string>> {
  const out: Partial<Record<GardenPlaceKey, string>> = {};
  for (const i of orderInbox(all.filter((x) => !LISTED_NOT_COUNTED.includes(x.source) && !x.blocked))) {
    const place = LANTERN_OF[i.source];
    if (!(place in out)) out[place] = i.decideAt;
  }
  return out;
}

export { LANTERN_OF };

/**
 * The decisions waiting, by kind: the one count's own rule (not listed-only, not blocked), each source once. A form is
 * counted twice over: under "form" (every form, as every reader of the total had it) and under "form:<its type>", so a
 * place can light for one type of form alone (the Gate for every outside form its board holds). Who may read it is unchanged.
 */
export function decisionsBySource(all: readonly Pick<InboxItem, "source" | "blocked" | "kind">[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of all) {
    if (LISTED_NOT_COUNTED.includes(i.source) || i.blocked) continue;
    out[i.source] = (out[i.source] ?? 0) + 1;
    if (i.source === "form" && typeof i.kind === "string" && i.kind.startsWith("form_")) {
      const type = `form:${i.kind.slice("form_".length)}`;
      out[type] = (out[type] ?? 0) + 1;
    }
  }
  return out;
}

/**
 * The rows that wait on this person and cannot be applied as the village stands (an org chart draft that cannot
 * publish), by kind. They are not decisions, so the one count leaves them out, and they still wait: a place lights
 * for them (the Fire's 5b, 28 Nov 2026).
 */
export function blockedBySource(all: readonly Pick<InboxItem, "source" | "blocked">[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of all) {
    if (LISTED_NOT_COUNTED.includes(i.source) || !i.blocked) continue;
    out[i.source] = (out[i.source] ?? 0) + 1;
  }
  return out;
}

/** The kinds whose queue did not load for this person: a place they light cannot say it is quiet (the Fire's 5c). */
export function failedSources(sections: readonly { source: InboxSource; state: string }[]): InboxSource[] {
  return Array.from(new Set(sections.filter((s) => s.state === "failed").map((s) => s.source)));
}

/**
 * The kinds the list carries and never counts (an application, a proposal from outside: LISTED_NOT_COUNTED) that have a
 * row waiting on this person, by NAME ONLY, sorted, each once. They light their place (the Gate's "Your move" for a
 * steward who holds the onboarding role). No count of applicants travels in the answer at all (Rye's rule): the
 * lantern needs only whether such rows wait.
 */
export function listedSources(all: readonly Pick<InboxItem, "source" | "blocked" | "touchesPerson">[]): InboxSource[] {
  // Only a row that waits on this person lights the place: an admin who may merely SEE the desk waits on nothing (QA P4-1).
  return Array.from(new Set(all.filter((i) => LISTED_NOT_COUNTED.includes(i.source) && !i.blocked && i.touchesPerson).map((i) => i.source))).sort();
}
