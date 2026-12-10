/**
 * A YES COVERS WHAT IS ACTUALLY WRITTEN (the coordinator, 9 Dec 2026, from the second view on #2382). The echo a
 * person's Yes and the confirm token are bound to was the call's arguments alone, so a target edited between the Yes
 * and the write (a draft that gained a change, a role card someone else reworded) was still written over. Now a
 * write the table below knows reads its target's state through the route's own GET, as the holder, at BOTH calls,
 * and that state rides in the echo. If it moved, the second call finds no Yes and no token for what it would now
 * write: nothing is written, and the agent asks again, so the person reads it as it is.
 *
 * ROUTE BY ROUTE, never a guess: a GET can carry a clock or a counter that moves on every read, and a guessed read
 * would refuse every write. A write the table does not name says so on the card ("not read"), and is bound to its
 * arguments as before. A known read that fails is "unreadable", and that is in the echo too, so a target that could
 * not be read at the Yes and can be read at the write is refused, not written.
 */
import type { ToolContext } from "./agentMcp";
import { echoHash } from "./agentTokens";

export type TargetSeen = { read: "seen"; state: string } | { read: "unreadable" } | { read: "none" };

interface TargetRule {
  /** The write, as METHOD and a path pattern with :params. */
  method: string;
  path: string;
  /** The GET that reads the target, with the write's :params filled in. */
  read: string;
  /** Which :param names the one thing inside the read's answer, when the answer lists many. */
  pick?: string;
}

/**
 * The writes whose target is read. The FAQ and org-draft reads were checked against their routes (a pathway keyed by
 * name; drafts listed with their id). The others pick by id or key, and when nothing matches, the whole answer stands
 * for the target: any change to it then refuses the write, which is noisy and never silent.
 */
export const TARGET_READS: readonly TargetRule[] = [
  // An org draft: its status, changes and vision, picked out of the list by id.
  { method: "POST", path: "/api/admin/org/drafts/:id/changes", read: "/api/admin/org/drafts", pick: "id" },
  { method: "PUT", path: "/api/admin/org/drafts/:id/vision", read: "/api/admin/org/drafts", pick: "id" },
  // A role card and the role's holders, picked out of the chart by the role's id.
  { method: "PUT", path: "/api/admin/org/roles/:id", read: "/api/org/chart", pick: "id" },
  { method: "POST", path: "/api/org/role-edit/:id", read: "/api/org/chart", pick: "id" },
  { method: "POST", path: "/api/admin/org/roles/:id/holders", read: "/api/org/chart", pick: "id" },
  { method: "PATCH", path: "/api/admin/org/seatings/:id", read: "/api/org/chart", pick: "id" },
  { method: "DELETE", path: "/api/admin/org/seatings/:id", read: "/api/org/chart", pick: "id" },
  // A role's power groups, read whole.
  { method: "PUT", path: "/api/admin/org-roles/:id/power-groups", read: "/api/admin/org-roles/:id/power-groups" },
  // A pathway's questions, picked out by the pathway's name.
  { method: "PUT", path: "/api/admin/faqs/:pathway", read: "/api/admin/faqs", pick: "pathway" },
  // A game variable, picked out by its key.
  { method: "PUT", path: "/api/admin/variables/:key", read: "/api/admin/variables", pick: "key" },
  // The two writes on the village's default list.
  { method: "PUT", path: "/api/admin/member-tasks/access/:userId", read: "/api/admin/member-tasks/access" },
  { method: "PUT", path: "/api/moon-review/rhythm", read: "/api/moon-review/rhythm" },
];

/** Keys a read answers that move on their own, never part of a target's state. */
const VOLATILE_KEY = /^(now|serverTime|generatedAt|fetchedAt|readAt|asOf|computedAt)$/;

/** The :params of a concrete path, or null when it does not match the pattern. */
export function paramsOf(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split("/").filter(Boolean);
  const a = path.split("?")[0]!.split("/").filter(Boolean);
  if (p.length !== a.length) return null;
  const out: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i]!.startsWith(":")) out[p[i]!.slice(1)] = decodeURIComponent(a[i]!);
    else if (p[i] !== a[i]) return null;
  }
  return out;
}

/** The rule a write falls under, with its params, or null. */
export function targetRuleFor(method: string, path: string): { rule: TargetRule; params: Record<string, string> } | null {
  const m = String(method ?? "").toUpperCase();
  for (const rule of TARGET_READS) {
    if (rule.method !== m) continue;
    const params = paramsOf(rule.path, path);
    if (params) return { rule, params };
  }
  return null;
}

/** The value with volatile keys taken out, at any depth. */
function steady(v: unknown, depth = 0): unknown {
  if (depth > 40) return null;
  if (Array.isArray(v)) return v.map((x) => steady(x, depth + 1));
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (!VOLATILE_KEY.test(k)) out[k] = steady(x, depth + 1);
    return out;
  }
  return v;
}

/**
 * The one thing named `want` inside an answer: an object's own property of that name, or the first object at any
 * depth whose id or key is `want`. Undefined when nothing matches, and the whole answer then stands for the target,
 * so any change to it refuses the write (fails closed).
 */
export function pickTarget(answer: unknown, want: string, depth = 0): unknown {
  if (depth > 40 || answer == null || typeof answer !== "object") return undefined;
  if (!Array.isArray(answer) && depth === 0 && Object.prototype.hasOwnProperty.call(answer, want)) return (answer as Record<string, unknown>)[want];
  if (!Array.isArray(answer)) {
    const o = answer as Record<string, unknown>;
    if (o.id === want || o.key === want) return o;
  }
  for (const v of Array.isArray(answer) ? answer : Object.values(answer as Record<string, unknown>)) {
    const hit = pickTarget(v, want, depth + 1);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

/** What a write's target is right now, read as the holder. Never throws. */
export async function readTarget(ctx: Pick<ToolContext, "dispatch">, method: string, path: string): Promise<TargetSeen> {
  const found = targetRuleFor(method, path);
  if (!found) return { read: "none" };
  const { rule, params } = found;
  const readPath = rule.read.replace(/:([A-Za-z]+)/g, (_, k: string) => encodeURIComponent(params[k] ?? ""));
  try {
    const a = await ctx.dispatch("GET", readPath);
    if (a.status >= 300) return { read: "unreadable" };
    const picked = rule.pick ? pickTarget(a.body, params[rule.pick] ?? "") : undefined;
    return { read: "seen", state: echoHash(steady(picked === undefined ? a.body : picked)) };
  } catch {
    return { read: "unreadable" };
  }
}

/** What rides in the echo: nothing for a write the table does not name, so its echo is what it always was. */
export function targetEcho(seen: TargetSeen): Record<string, unknown> {
  return seen.read === "none" ? {} : { target: seen.read === "seen" ? seen.state : "unreadable" };
}
