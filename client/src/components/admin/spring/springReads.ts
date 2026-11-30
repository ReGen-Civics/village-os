/**
 * THE SPRING'S READS: routes that already exist, read as the person (design/SPRING.md 2.3 and 4.3), and nothing new on
 * the server. Each read keeps its status, the moment its answer arrived and, for a refusal, nothing of the body but the
 * status: a 401 or 403 becomes a refusal line that names the power, and the body's raw `error` word is never shown
 * (design 2.10, C3). A read that fails stays failed: the page says it could not be read, never "well" and never zero.
 *
 * /health answers 503 with its own body when the database is down. That body is the fact, so a read may keep the body
 * of a non-OK answer (`keepBody`), and the facts read it as "the database did not answer", never as "could not read".
 */
import { useEffect, useState } from "react";
import { authHeaders } from "@/components/admin/adminApi";
import type { Read } from "./springFacts";

/** The routes Now reads, each one that exists today behind its own gate (design 2.3, the Read column). */
export const SPRING_ROUTES = {
  health: "/health",
  failures: "/api/admin/failures",
  integrations: "/api/admin/integrations",
  signing: "/api/admin/identity/signing-key",
  crashes: "/api/admin/client-crashes",
  letters: "/api/admin/letter-drafts",
  launch: "/api/admin/launch",
  capacity: "/api/admin/server-capacity",
  platform: "/api/platform/info",
} as const;

export type SpringRoute = keyof typeof SPRING_ROUTES;

/** One read. `round` reads it again when it changes (the page's Read again). */
export function useSpringRead<T>(route: SpringRoute, token: string, round: number, keepBody = false): Read<T> {
  const [state, setState] = useState<Read<T>>({ phase: "loading" });
  useEffect(() => {
    let live = true;
    setState({ phase: "loading" });
    fetch(SPRING_ROUTES[route], { headers: authHeaders(token), cache: "no-store" })
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (!live) return;
        const at = Date.now();
        if (r.ok && body && typeof body === "object") setState({ phase: "ready", body: body as T, at });
        else if (keepBody && body && typeof body === "object" && r.status !== 401 && r.status !== 403) setState({ phase: "ready", body: body as T, at });
        else setState({ phase: "failed", status: r.status, at });
      })
      .catch(() => {
        if (live) setState({ phase: "failed", status: 0, at: Date.now() });
      });
    return () => {
      live = false;
    };
  }, [route, token, round, keepBody]);
  return state;
}
