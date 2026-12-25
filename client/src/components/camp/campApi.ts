/**
 * The camp's HTTP surface, client side. The doors are listed at the head of server/routes/camp.ts; this file only
 * calls them. A guest is known by a cookie this browser cannot read, a member by the usual token, and `gameFetch`
 * carries both. A refusal's words arrive in the reader's language already (lib/serverWords).
 */
import { t } from "@lingui/core/macro";
import { gameFetch } from "@/lib/gameApi";
import type { CampDoor } from "@shared/camp";

export type DoorView = CampDoor & { camp: boolean; mail: boolean };

export class CampRefused extends Error {
  constructor(message: string, readonly status: number, readonly code: string, readonly host = false) {
    super(message);
  }
}

/** What a reader is told when an act did not go through: the village's own words, or the plain sentence. */
export const whyNot = (e?: unknown): string => (e instanceof CampRefused ? e.message : t({ message: "That did not work. Try again in a moment.", context: "camp" }));

export async function campCall<T = { ok: true }>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await gameFetch(`/api/camp${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  } catch {
    throw new CampRefused(t({ message: "That did not reach the village. Check your connection and try again.", context: "camp" }), 0, "offline");
  }
  const b = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string; host?: boolean };
  if (!res.ok) throw new CampRefused(b.error || whyNot(), res.status, b.code ?? "", b.host === true);
  return b;
}
