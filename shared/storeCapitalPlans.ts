/**
 * THE STORE'S CAPITAL PLANS: the village's own planning documents, linked (Rye, 30 Nov 2026). Pure: the shape, the
 * cleaning and who may see a row, shared by the route (server/routes/storeCapitalPlans.ts) and the Store's room.
 *
 * The platform keeps a title, a line about it and the link. The figures stay in the documents. The list lives in ONE
 * `app_config` document (`store-capital-plans`): a short list, replaced whole, needs no table of its own.
 *
 * WHO MAY SEE A ROW is its `audience`. Rye's words, to the Store's question 3: "Never investors - this is the next step
 * for them - they get 1 key to see the investor page and they can get another key (TBD how we give it out) to see the
 * capital plan and more details as they progress on their journey - this requires signing an NDA". So today a row is
 * seen by everyone the Store opens for, or by admins only, and never by an investor. A later audience for that second
 * key is one more member of `PLAN_AUDIENCES` and one more line in `mayRead`; nothing else changes shape.
 *
 * WHO MAY CHANGE THE LIST: an admin, or the holder of `role.pay` (Rye, question 7: "yes"). Decided by the route.
 */

export const CAPITAL_PLANS_DOC = "store-capital-plans";
export const CAPITAL_PLANS_ROUTE = "/api/admin/store/capital-plans";

/** Who may see a row. Add the investors' second key here when its giving is decided, never before. */
export const PLAN_AUDIENCES = ["store", "admins"] as const;
export type PlanAudience = (typeof PLAN_AUDIENCES)[number];

export const PLAN_LIMITS = { rows: 40, title: 120, note: 280, url: 2000 } as const;

export interface CapitalPlan {
  id: string;
  title: string;
  /** One line about it, optional. */
  note: string;
  /** https only. */
  url: string;
  audience: PlanAudience;
  /** ISO time the row was last saved. */
  updatedAt: string;
  /** The name of whoever last saved it. */
  updatedBy: string;
}

export interface CapitalPlansDoc {
  plans: CapitalPlan[];
  /** Bumped on every save, so two people in two tabs never save over each other. */
  revision: number;
}

/** What a reader is: the answers `mayRead` needs. */
export interface PlanReader {
  isAdmin: boolean;
  /** Whether the Store opens for this person (the garden's own answer). */
  storeOpens: boolean;
}

/** Whether this reader may see a row with this audience. An investor's key never reaches here: the Store does not open for it. */
export function mayRead(audience: PlanAudience, r: PlanReader): boolean {
  switch (audience) {
    case "admins":
      return r.isAdmin;
    case "store":
      return r.isAdmin || r.storeOpens;
  }
}

/** The stored document, read safely: anything out of shape is left out, never guessed. */
export function readPlans(doc: unknown): CapitalPlansDoc {
  const d = doc as Partial<CapitalPlansDoc> | null;
  const revision = Number.isSafeInteger(d?.revision) ? Number(d!.revision) : 0;
  const plans = Array.isArray(d?.plans) ? d!.plans.filter(isPlan) : [];
  return { plans, revision };
}

function isPlan(p: unknown): p is CapitalPlan {
  const x = p as Partial<CapitalPlan> | null;
  return (
    !!x &&
    typeof x.id === "string" &&
    typeof x.title === "string" &&
    typeof x.note === "string" &&
    typeof x.url === "string" &&
    isHttps(x.url) &&
    (PLAN_AUDIENCES as readonly string[]).includes(String(x.audience)) &&
    typeof x.updatedAt === "string" &&
    typeof x.updatedBy === "string"
  );
}

/** Only https survives: a `javascript:` link would run in the next reader's browser, and a plain http link leaks the address. */
export function isHttps(url: string): boolean {
  return /^https:\/\/[^\s/?#@]+\.[^\s/?#@]+(?:[/?#]\S*)?$/i.test(url);
}

export interface IncomingPlan {
  id?: unknown;
  title?: unknown;
  note?: unknown;
  url?: unknown;
  audience?: unknown;
}

/**
 * A list as a person sent it, cleaned against the stored one: each row trimmed and checked, a row that did not change
 * keeps its stamp, a new or changed row is stamped now by this person. Answers the first problem in words, or the list.
 */
export function cleanPlans(
  incoming: unknown,
  stored: readonly CapitalPlan[],
  by: { name: string; now: string; newId: () => string },
): { ok: true; plans: CapitalPlan[] } | { ok: false; problem: string } {
  if (!Array.isArray(incoming)) return { ok: false, problem: "Send the list of plans." };
  if (incoming.length > PLAN_LIMITS.rows) return { ok: false, problem: `That is more than ${PLAN_LIMITS.rows} plans. Take some out first.` };
  const old = new Map(stored.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const out: CapitalPlan[] = [];
  for (const raw of incoming as IncomingPlan[]) {
    const title = String(raw?.title ?? "").trim();
    const note = String(raw?.note ?? "").trim();
    const url = String(raw?.url ?? "").trim();
    const audience = String(raw?.audience ?? "");
    if (!title) return { ok: false, problem: "Give each plan a title." };
    if (title.length > PLAN_LIMITS.title) return { ok: false, problem: `"${title.slice(0, 40)}" has a title longer than ${PLAN_LIMITS.title} letters.` };
    if (note.length > PLAN_LIMITS.note) return { ok: false, problem: `The line about "${title}" is longer than ${PLAN_LIMITS.note} letters.` };
    if (url.length > PLAN_LIMITS.url || !isHttps(url)) return { ok: false, problem: `"${title}" needs a link starting https://` };
    if (!(PLAN_AUDIENCES as readonly string[]).includes(audience)) return { ok: false, problem: `Say who may see "${title}".` };
    const id = typeof raw?.id === "string" && old.has(raw.id) ? raw.id : by.newId();
    if (seen.has(id)) return { ok: false, problem: "The same plan is in the list twice." };
    seen.add(id);
    const before = old.get(id);
    const same = before && before.title === title && before.note === note && before.url === url && before.audience === audience;
    out.push(same ? before : { id, title, note, url, audience: audience as PlanAudience, updatedAt: by.now, updatedBy: by.name });
  }
  return { ok: true, plans: out };
}

/** What changed between two lists, by title, for the admin record. The link is never named. */
export function planChanges(before: readonly CapitalPlan[], after: readonly CapitalPlan[]): { added: string[]; changed: string[]; removed: string[] } {
  const b = new Map(before.map((p) => [p.id, p]));
  const a = new Map(after.map((p) => [p.id, p]));
  return {
    added: after.filter((p) => !b.has(p.id)).map((p) => p.title),
    changed: after.filter((p) => b.has(p.id) && b.get(p.id) !== p && b.get(p.id)!.updatedAt !== p.updatedAt).map((p) => p.title),
    removed: before.filter((p) => !a.has(p.id)).map((p) => p.title),
  };
}

/** The answer a reader gets: only the rows they may see, and whether they may change the list. */
export interface CapitalPlansAnswer {
  plans: CapitalPlan[];
  revision: number;
  mayChange: boolean;
}
