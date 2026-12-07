/**
 * A visitor's own Human Design and Gene Keys, client side (server/routes/visitorGeneKeys.ts). The page is the
 * member's own (client/src/pages/GeneKeys.tsx, `visitor`); only where it reads and saves changes.
 *
 * NO BIRTH DATA IS EVER SENT FROM HERE, as for a member: a save carries the chart read in this browser.
 */
import type { Chart, GeneKeysSource, GeneKeysView, NatalSigns } from "@shared/geneKeys";
import { GeneKeysRefusal } from "./geneKeysApi";

export const VISITOR_GENE_KEYS = "/api/visitor/me/gene-keys";
/** The birth-town list, as the member's page reads it, through the visitor's own door. */
export const VISITOR_PLACES = `${VISITOR_GENE_KEYS}/places`;

export type VisitorLines = GeneKeysView & { source: string | null; signs: NatalSigns; stale: boolean; savedAt: string };

/** Where a visitor stands: the module closed to them, not signed in, or open with what they have. */
export type VisitorGeneKeysStanding =
  | { state: "closed" }
  | { state: "signed-out" }
  | { state: "open"; geneKeys: VisitorLines | null; fromApplication: string | null };

export async function readVisitorGeneKeys(): Promise<VisitorGeneKeysStanding> {
  const res = await fetch(VISITOR_GENE_KEYS, { credentials: "same-origin" });
  // Closed to visitors: a 404 (off, or a preview), or 401 auth_required (members only, server/lib/visitorDoors.ts).
  // Any other 401 is a device with no verified visit.
  if (res.status === 404) return { state: "closed" };
  if (!res.ok) {
    const answer = (await res.json().catch(() => ({}))) as { error?: string };
    return answer.error === "auth_required" ? { state: "closed" } : { state: "signed-out" };
  }
  const body = (await res.json().catch(() => ({}))) as { geneKeys?: VisitorLines | null; fromApplication?: string | null };
  return { state: "open", geneKeys: body.geneKeys ?? null, fromApplication: body.fromApplication ?? null };
}

async function send<T>(method: "PUT" | "DELETE", body?: unknown): Promise<T> {
  const res = await fetch(VISITOR_GENE_KEYS, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const answer = await res.json().catch(() => ({}));
  if (!res.ok) {
    const sentence = typeof answer?.error === "string" && /\s/.test(answer.error) ? answer.error : typeof answer?.message === "string" ? answer.message : null;
    // The server's own sentence when it has one; otherwise the page says it in its own words.
    if (sentence) throw new GeneKeysRefusal(sentence, res.status);
    throw new Error(`visitor gene keys ${method} answered ${res.status}`);
  }
  return answer as T;
}

export async function saveVisitorGeneKeys(save: { chart: Chart; source: GeneKeysSource; signs?: NatalSigns }): Promise<VisitorLines | null> {
  return (await send<{ geneKeys: VisitorLines | null }>("PUT", save)).geneKeys ?? null;
}

export async function removeVisitorGeneKeys(): Promise<boolean> {
  return (await send<{ removed: boolean }>("DELETE")).removed;
}
